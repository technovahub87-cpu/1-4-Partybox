import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Layers, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type CritterKind = 'panda' | 'fox' | 'frog' | 'lion' | 'elephant' | 'koala';

interface StackedCritter {
  kind: CritterKind;
  offsetX: number;
  width: number;
  height: number;
  squash: number;
  happyTimer: number;
}

interface FallingCritter {
  kind: CritterKind;
  x: number;
  y: number;
  vy: number;
  width: number;
  height: number;
}

interface TumbledCritter {
  kind: CritterKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  width: number;
  height: number;
  life: number;
}

interface TowerLane {
  laneIdx: 0 | 1;
  laneX: number;
  label: string;
  accentColor: string;
  tower: StackedCritter[];
  swayPhase: number;
  swayAmp: number;
  cameraY: number;
  cranePhase: number;
  craneSpeed: number;
  nextKind: CritterKind;
  falling: (FallingCritter & { dropperId: 1 | 2 | 3 | 4 }) | null;
  bestHeight: number;
  lastMilestone: number;
}

interface StackPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  laneIdx: 0 | 1;
  score: number;
  combo: number;
  maxCombo: number;
  bestHeight: number;
  cooldown: number;
  aiTargetOffset: number;
}

interface SparkleFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
  star: boolean;
}

const ARENA_W = 800;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const BASE_GROUND_Y = 524;
const LAYER_STEP = 68;
const CRITTER_H = 74;
const CRITTER_KINDS: CritterKind[] = ['lion', 'frog', 'panda', 'fox', 'elephant', 'koala'];

function computeSafeStage(cssW: number, cssH: number, uiPadCount: number) {
  let padSide = 8;
  let padTop = 6;
  let padBot = cssW >= 640 ? 118 : 108;
  if (uiPadCount >= 2) {
    const wingW = Math.max(1, cssW - 232);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 116 : 108;
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 118 : 108;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 8;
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

function tracePlumpCritterBody(ctx: CanvasRenderingContext2D, hw: number, hh: number) {
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.bezierCurveTo(hw * 0.72, -hh, hw * 1.04, -hh * 0.45, hw, hh * 0.12);
  ctx.bezierCurveTo(hw * 1.02, hh * 0.76, hw * 0.65, hh, 0, hh);
  ctx.bezierCurveTo(-hw * 0.65, hh, -hw * 1.02, hh * 0.76, -hw, hh * 0.12);
  ctx.bezierCurveTo(-hw * 1.04, -hh * 0.45, -hw * 0.72, -hh, 0, -hh);
  ctx.closePath();
}

export const AnimalStackGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<StackPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padDropTriggerRef = useRef<Record<number, boolean>>({});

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

    const is2v2 = selectedMode === '2v2';
    const total = is2v2 ? 4 : 2;
    const uiPadCount = is2v2 ? 4 : playerCount === 1 ? 1 : 2;
    const baseWidth = 192;

    const lanes: TowerLane[] = [
      {
        laneIdx: 0,
        laneX: 215,
        label: is2v2 ? 'TEAM A (P1+P3)' : 'P1',
        accentColor: PLAYER_SLOTS[0].hex,
        tower: [{ kind: 'lion', offsetX: 0, width: baseWidth, height: CRITTER_H, squash: 0, happyTimer: 0 }],
        swayPhase: 0,
        swayAmp: 0,
        cameraY: 0,
        cranePhase: 0.4,
        craneSpeed: 2.3,
        nextKind: CRITTER_KINDS[1],
        falling: null,
        bestHeight: 1,
        lastMilestone: 1,
      },
      {
        laneIdx: 1,
        laneX: 585,
        label: is2v2 ? 'TEAM B (P2+P4)' : playerCount === 1 ? 'AI' : 'P2',
        accentColor: PLAYER_SLOTS[1].hex,
        tower: [{ kind: 'lion', offsetX: 0, width: baseWidth, height: CRITTER_H, squash: 0, happyTimer: 0 }],
        swayPhase: 1.4,
        swayAmp: 0,
        cameraY: 0,
        cranePhase: 1.5,
        craneSpeed: 2.3,
        nextKind: CRITTER_KINDS[2],
        falling: null,
        bestHeight: 1,
        lastMilestone: 1,
      },
    ];

    const players: StackPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const laneIdx: 0 | 1 = slot.id === 1 || slot.id === 3 ? 0 : 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        laneIdx,
        score: 0,
        combo: 0,
        maxCombo: 1,
        bestHeight: 1,
        cooldown: 0,
        aiTargetOffset: (Math.random() - 0.5) * 14,
      };
    });

    const tumbled: TumbledCritter[] = [];
    const sparkles: SparkleFX[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number; scale: number }> = [];

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let feverTriggered = false;
    let screenShake = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 20, withStars = true) => {
      for (let i = 0; i < count; i++) {
        if (sparkles.length >= 120) sparkles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = 75 + Math.random() * 225;
        const life = 0.42 + Math.random() * 0.36;
        sparkles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 55,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life,
          maxLife: life,
          size: 3.4 + Math.random() * 4.4,
          star: withStars && i % 2 === 0,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 92) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 12, maxR, color, life: 0.36 });
    };

    const getTowerTopY = (lane: TowerLane) => {
      let y = BASE_GROUND_Y;
      for (const _c of lane.tower) y -= LAYER_STEP;
      return y;
    };

    const getTowerTopWorldX = (lane: TowerLane) => {
      const topCritter = lane.tower[lane.tower.length - 1];
      const swayShift = Math.sin(lane.swayPhase) * lane.swayAmp;
      return lane.laneX + topCritter.offsetX + swayShift;
    };

    const getCritterSwingX = (lane: TowerLane) => {
      return lane.laneX + Math.sin(lane.cranePhase) * 124;
    };

    const drawCritter = (
      kind: CritterKind,
      cx: number,
      cy: number,
      w: number,
      h: number,
      squash: number,
      happy: boolean,
      worried: boolean
    ) => {
      const sx = 1 + squash * 0.16;
      const sy = 1 - squash * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      const hw = w / 2;
      const hh = h / 2;

      // Soft contact shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, hh - 1, hw * 0.92, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;

      if (kind === 'panda') {
        ctx.fillStyle = '#1E293B';
        for (const ex of [-hw * 0.6, hw * 0.6]) {
          ctx.beginPath();
          ctx.arc(ex, -hh + 3, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(-hw * 0.25, -hh * 0.3, 4, 0, 0, hw * 1.1);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(1, '#CBD5E1');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw, hh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.ellipse(-hw * 0.33, -2, 10, 8, -0.22, 0, Math.PI * 2);
        ctx.ellipse(hw * 0.33, -2, 10, 8, 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'fox') {
        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.ellipse(hw + 6, 4, 13.5, 8.5, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath();
        ctx.ellipse(hw + 12, 1, 5.5, 4, -0.45, 0, Math.PI * 2);
        ctx.fill();

        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#EA580C';
          ctx.beginPath();
          ctx.moveTo(dir * (hw * 0.7), -hh + 6);
          ctx.lineTo(dir * (hw * 0.46), -hh - 15);
          ctx.lineTo(dir * (hw * 0.2), -hh + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(-hw * 0.25, -hh * 0.3, 4, 0, 0, hw * 1.1);
        g.addColorStop(0, '#FDBA74');
        g.addColorStop(0.55, '#F97316');
        g.addColorStop(1, '#9A3412');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw, hh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath();
        ctx.ellipse(0, 9, hw * 0.54, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'frog') {
        ctx.fillStyle = '#22C55E';
        for (const ex of [-hw * 0.4, hw * 0.4]) {
          ctx.beginPath();
          ctx.arc(ex, -hh + 3, 11.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(-hw * 0.25, -hh * 0.3, 4, 0, 0, hw * 1.1);
        g.addColorStop(0, '#86EFAC');
        g.addColorStop(0.55, '#22C55E');
        g.addColorStop(1, '#14532D');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw, hh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#DCFCE7';
        ctx.beginPath();
        ctx.ellipse(0, 10, hw * 0.56, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'lion') {
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const rx = hw + 9 + (i % 2 === 0 ? 4.5 : -1);
          const ry = hh + 7 + (i % 2 === 0 ? 4.5 : -1);
          const px = Math.cos(a) * rx;
          const py = Math.sin(a) * ry;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const g = ctx.createRadialGradient(-hw * 0.2, -hh * 0.25, 4, 0, 0, hw);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.6, '#FACC15');
        g.addColorStop(1, '#D97706');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw * 0.86, hh * 0.86);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.ellipse(0, 8, 15, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'elephant') {
        ctx.fillStyle = '#60A5FA';
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(dir * (hw + 5), -2, 12, 16, dir * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(-hw * 0.25, -hh * 0.3, 4, 0, 0, hw * 1.1);
        g.addColorStop(0, '#BFDBFE');
        g.addColorStop(0.55, '#60A5FA');
        g.addColorStop(1, '#1D4ED8');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw, hh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#93C5FD';
        ctx.beginPath();
        ctx.moveTo(-6, 1);
        ctx.quadraticCurveTo(-8, 15, -1, 19);
        ctx.quadraticCurveTo(6, 21, 7, 15);
        ctx.quadraticCurveTo(5, 8, 6, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#94A3B8';
          ctx.beginPath();
          ctx.arc(dir * (hw * 0.68), -hh + 6, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(dir * (hw * 0.68), -hh + 6, 6.8, 0, Math.PI * 2);
          ctx.fill();
        }
        const g = ctx.createRadialGradient(-hw * 0.25, -hh * 0.3, 4, 0, 0, hw * 1.1);
        g.addColorStop(0, '#E2E8F0');
        g.addColorStop(0.55, '#94A3B8');
        g.addColorStop(1, '#475569');
        ctx.fillStyle = g;
        tracePlumpCritterBody(ctx, hw, hh);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.ellipse(0, 3, 6.8, 9.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular cheek/forehead highlight
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(-hw * 0.28, -hh * 0.56, hw * 0.38, 6, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Glossy expressive eyes
      const eyeY = kind === 'frog' ? -hh + 3 : -3;
      const eyeSpread = kind === 'frog' ? hw * 0.4 : hw * 0.33;
      for (const dir of [-1, 1]) {
        ctx.fillStyle = kind === 'panda' ? '#FFFFFF' : '#090514';
        ctx.beginPath();
        ctx.arc(dir * eyeSpread, eyeY, worried ? 5.0 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(dir * eyeSpread - 1.2, eyeY - 1.3, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      if (happy) {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.65)';
        ctx.beginPath();
        ctx.arc(-hw * 0.5, 5, 5.4, 0, Math.PI * 2);
        ctx.arc(hw * 0.5, 5, 5.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (worried) {
        ctx.arc(0, 11, 5.8, Math.PI * 1.15, Math.PI * 1.85);
      } else {
        ctx.arc(0, 4, 6.2, 0.15, Math.PI - 0.15);
      }
      ctx.stroke();

      ctx.restore();
    };

    const drawCanopyBackground = (
      vLeft: number,
      vTop: number,
      vRight: number,
      vBottom: number,
      isFinalTen: boolean
    ) => {
      const avgCam = (lanes[0].cameraY + lanes[1].cameraY) * 0.5;
      const skyShift = Math.min(1, avgCam / 420);
      const bg = ctx.createLinearGradient(0, vTop, 0, vBottom);
      bg.addColorStop(0, isFinalTen ? '#7C2D12' : skyShift > 0.5 ? '#0C4A6E' : '#0B2E1E');
      bg.addColorStop(0.6, isFinalTen ? '#15803D' : '#14532D');
      bg.addColorStop(1, '#052E16');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, vLeft, vTop, vRight, vBottom);
      ctx.fill();

      // Warm diagonal sunbeams
      ctx.save();
      const beam = ctx.createLinearGradient(80, vTop, 560, vBottom);
      beam.addColorStop(0, isFinalTen ? 'rgba(253, 224, 71, 0.28)' : 'rgba(254, 240, 138, 0.16)');
      beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(40, vTop);
      ctx.lineTo(270, vTop);
      ctx.lineTo(660, vBottom);
      ctx.lineTo(340, vBottom);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Bamboo stalks behind lanes
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.18)';
      ctx.lineWidth = 14;
      for (const bx of [50, 210, 400, 590, 750]) {
        ctx.beginPath();
        ctx.moveTo(bx, vTop);
        ctx.lineTo(bx + Math.sin(elapsed * 0.7 + bx) * 6, vBottom);
        ctx.stroke();
      }

      // Soft drifting clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 260 + elapsed * 14) % (ARENA_W + 180)) - 90;
        const cy = Math.max(vTop + 68, 86) + (i % 2) * 54;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 56, 20, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 26, cy - 10, 34, 17, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lush undulating Meadow Floor extending edge-to-edge (zero fillRect!)
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.moveTo(vLeft, BASE_GROUND_Y + 14);
      ctx.quadraticCurveTo(ARENA_W * 0.5, BASE_GROUND_Y + 3, vRight, BASE_GROUND_Y + 14);
      ctx.lineTo(vRight, vBottom);
      ctx.lineTo(vLeft, vBottom);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(vLeft, BASE_GROUND_Y + 14);
      ctx.quadraticCurveTo(ARENA_W * 0.5, BASE_GROUND_Y + 3, vRight, BASE_GROUND_Y + 14);
      ctx.stroke();
    };

    const triggerDrop = (p: StackPlayer) => {
      const lane = lanes[p.laneIdx];
      if (lane.falling || p.cooldown > 0) return;
      const swingX = getCritterSwingX(lane);
      const topY = getTowerTopY(lane);
      const w = Math.max(96, baseWidth - Math.min(28, lane.tower.length * 1.4));
      const craneScreenY = Math.max(78, topY + lane.cameraY - 182);
      lane.falling = {
        kind: lane.nextKind,
        x: swingX,
        y: craneScreenY - lane.cameraY + 42,
        vy: 195,
        width: w,
        height: CRITTER_H,
        dropperId: p.id,
      };
      lane.nextKind = CRITTER_KINDS[Math.floor(Math.random() * CRITTER_KINDS.length)];
      p.cooldown = 0.25;
      p.aiTargetOffset = (Math.random() - 0.5) * 14;
      soundEngine.playClick();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Towers Above!` : 'Animal Stack Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: StackPlayer) => p.score === topScore;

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
          headline = `2v2 Stack Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const peakHeight = Math.max(...players.map((p) => p.bestHeight), 1);
      const peakMult = Math.max(...players.map((p) => p.maxCombo), 1);

      const matchResult: MatchResult = {
        headline,
        subline: 'Bamboo Canopy Animal Stack Championship complete.',
        highlights: [
          `Tallest Stack: ${peakHeight} critters`,
          `Peak Multiplier: x${peakMult}`,
        ],
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.bestHeight} HIGH`,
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
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.4);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer * 1.45);
        if (ceil !== lastCountdown && ceil >= 1 && ceil <= 3) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('STACK!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const isFinalTen = remaining <= FEVER_THRESHOLD;
        const feverMult = isFinalTen ? 2 : 1;

        if (isFinalTen && !feverTriggered) {
          feverTriggered = true;
          setIsFeverHud(true);
          screenShake = 0.55;
          soundEngine.playFrenzyAlert();
          spawnRing(ARENA_W * 0.5, ARENA_H * 0.42, '#FACC15', 320);
          callouts.push({
            x: ARENA_W * 0.5,
            y: ARENA_H * 0.32,
            text: 'CANOPY FEVER · 2X!',
            color: '#FDE047',
            life: 1.5,
            scale: 1.4,
          });
        }

        for (const lane of lanes) {
          const speedBoost = isFinalTen ? 1.15 : 1;
          lane.cranePhase += dt * (lane.craneSpeed * speedBoost + Math.min(1.5, lane.tower.length * 0.08));
          lane.swayPhase += dt * (2.6 + Math.min(1.8, lane.tower.length * 0.1));

          const targetCam = Math.max(0, lane.tower.length * 46 - 175);
          lane.cameraY += (targetCam - lane.cameraY) * Math.min(1, dt * 4.5);

          for (const c of lane.tower) {
            c.squash = Math.max(0, c.squash - dt * 4.5);
            c.happyTimer = Math.max(0, c.happyTimer - dt);
          }

          if (lane.falling) {
            const f = lane.falling;
            const dropper = players.find((pl) => pl.id === f.dropperId) ?? players[0];
            f.vy += 1100 * dt;
            f.y += f.vy * dt;

            const topY = getTowerTopY(lane);
            const targetLandY = topY - f.height / 2 + 4;
            if (f.y >= targetLandY) {
              const topCritter = lane.tower[lane.tower.length - 1];
              const towerTopWorldX = getTowerTopWorldX(lane);
              const dx = f.x - towerTopWorldX;
              const maxAllowed = (topCritter.width + f.width) * 0.4;

              if (Math.abs(dx) <= maxAllowed) {
                const isPerfect = Math.abs(dx) <= 15;
                const snappedOffset = isPerfect
                  ? topCritter.offsetX
                  : topCritter.offsetX + dx * 0.85;

                lane.tower.push({
                  kind: f.kind,
                  offsetX: snappedOffset,
                  width: f.width,
                  height: f.height,
                  squash: 1,
                  happyTimer: isPerfect ? 1.1 : 0.4,
                });

                lane.bestHeight = Math.max(lane.bestHeight, lane.tower.length);
                for (const mate of players.filter((pl) => pl.laneIdx === lane.laneIdx)) {
                  mate.bestHeight = Math.max(mate.bestHeight, lane.bestHeight);
                }
                const milestone = Math.floor(lane.tower.length / 5) * 5;
                if (milestone >= 5 && milestone > lane.lastMilestone) {
                  lane.lastMilestone = milestone;
                  dropper.score += 12 * feverMult;
                  callouts.push({
                    x: lane.laneX,
                    y: targetLandY + lane.cameraY - 64,
                    text: `${milestone} HIGH! +${12 * feverMult}`,
                    color: '#4ADE80',
                    life: 1.1,
                    scale: 1.22,
                  });
                }

                if (isPerfect) {
                  dropper.combo += 1;
                  const streakMult = Math.min(4, Math.max(1, dropper.combo + 1));
                  if (streakMult > dropper.maxCombo) dropper.maxCombo = streakMult;
                  lane.swayAmp = Math.max(0, lane.swayAmp * 0.62);
                  const pts = 5 * streakMult * feverMult;
                  dropper.score += pts;

                  soundEngine.playCritterDrop(true);
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  if (streakMult >= 3) screenShake = Math.max(screenShake, 0.24);

                  spawnBurst(towerTopWorldX, targetLandY + lane.cameraY, '#FDE047', 24, true);
                  spawnRing(towerTopWorldX, targetLandY + lane.cameraY, '#FDE047', 102);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: lane.laneX,
                    y: targetLandY + lane.cameraY - 32,
                    text: `PERFECT x${streakMult}! +${pts}`,
                    color: '#FDE047',
                    life: 1.0,
                    scale: 1.18,
                  });
                } else {
                  dropper.combo = 0;
                  lane.swayAmp = Math.min(28, lane.swayAmp + Math.abs(dx) * 0.22);
                  const pts = 4 * feverMult;
                  dropper.score += pts;
                  spawnBurst(f.x, targetLandY + lane.cameraY, dropper.color, 13, false);
                  spawnRing(f.x, targetLandY + lane.cameraY, dropper.color, 68);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: lane.laneX,
                    y: targetLandY + lane.cameraY - 26,
                    text: `+${pts} STACK!`,
                    color: dropper.color,
                    life: 0.78,
                    scale: 1.0,
                  });
                  soundEngine.playCritterDrop(false);
                }
                syncHud();
              } else {
                dropper.combo = 0;
                screenShake = Math.max(screenShake, 0.42);
                if (tumbled.length >= 20) tumbled.shift();
                tumbled.push({
                  kind: f.kind,
                  x: f.x,
                  y: targetLandY + lane.cameraY,
                  vx: dx > 0 ? 135 : -135,
                  vy: -155,
                  rot: 0,
                  vRot: dx > 0 ? 5 : -5,
                  width: f.width,
                  height: f.height,
                  life: 1.2,
                });
                if (lane.tower.length > 2) {
                  const popped = lane.tower.pop()!;
                  if (tumbled.length >= 20) tumbled.shift();
                  tumbled.push({
                    kind: popped.kind,
                    x: towerTopWorldX,
                    y: topY + lane.cameraY,
                    vx: dx > 0 ? -95 : 95,
                    vy: -190,
                    rot: 0,
                    vRot: -4,
                    width: popped.width,
                    height: popped.height,
                    life: 1.2,
                  });
                }
                lane.swayAmp = Math.max(0, lane.swayAmp * 0.5);
                dropper.score = Math.max(0, dropper.score - 2);
                spawnBurst(towerTopWorldX, targetLandY + lane.cameraY, '#FB7185', 20, true);
                spawnRing(towerTopWorldX, targetLandY + lane.cameraY, '#EF4444', 96);
                if (callouts.length >= 16) callouts.shift();
                callouts.push({
                  x: lane.laneX,
                  y: targetLandY + lane.cameraY - 30,
                  text: 'WOBBLE TOPPLE!',
                  color: '#FB7185',
                  life: 0.95,
                  scale: 1.15,
                });
                soundEngine.playTowerTopple();
                syncHud();
              }
              lane.falling = null;
            }
          }
        }

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          const lane = lanes[p.laneIdx];
          if (p.isAi) {
            const targetX = getTowerTopWorldX(lane) + p.aiTargetOffset;
            const swingX = getCritterSwingX(lane);
            if (!lane.falling && p.cooldown <= 0 && Math.abs(swingX - targetX) < 9) {
              triggerDrop(p);
            }
          } else {
            const k = keysHeldRef.current;
            const keyTriggered =
              (p.id === 1 && (k.has(' ') || k.has('w'))) ||
              (p.id === 2 && (k.has('enter') || k.has('arrowup'))) ||
              (p.id === 3 && (k.has('u') || k.has('i'))) ||
              (p.id === 4 && (k.has('r') || k.has('t')));

            if (padDropTriggerRef.current[p.id] || keyTriggered) {
              padDropTriggerRef.current[p.id] = false;
              triggerDrop(p);
            }
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.2) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
        }

        if (remaining <= 0) {
          setTimeLeft(0);
          finishMatch();
        }
      }

      for (let i = tumbled.length - 1; i >= 0; i--) {
        const tb = tumbled[i];
        tb.x += tb.vx * dt;
        tb.y += tb.vy * dt;
        tb.vy += 680 * dt;
        tb.rot += tb.vRot * dt;
        tb.life -= dt;
        if (tb.life <= 0) tumbled.splice(i, 1);
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11);
        sw.life -= dt;
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 220 * dt;
        sp.life -= dt;
        if (sp.life <= 0) sparkles.splice(i, 1);
      }

      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, uiPadCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#052E16';
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const vl = -offsetX / scaleView;
      const vt = -offsetY / scaleView;
      const vr = (cssW - offsetX) / scaleView;
      const vb = (cssH - offsetY) / scaleView;
      const isFinalTen = remaining <= FEVER_THRESHOLD && countdownTimer <= 0;

      drawCanopyBackground(vl - 40, vt - 40, vr + 40, vb + 40, isFinalTen);

      if (isFinalTen) {
        ctx.save();
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'CANOPY FEVER · 2X POINTS!';
        ctx.strokeText(fText, ARENA_W * 0.5, 58);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(fText, ARENA_W * 0.5, 58);
        ctx.restore();
      }

      for (const lane of lanes) {
        const cam = lane.cameraY;
        const groundScreenY = BASE_GROUND_Y + cam;

        // Carved Organic Bamboo Log Pedestal (zero roundRect!)
        if (groundScreenY < vb + 40) {
          const pedGrad = ctx.createLinearGradient(lane.laneX - 105, 0, lane.laneX + 105, 0);
          pedGrad.addColorStop(0, '#78350F');
          pedGrad.addColorStop(0.5, '#D97706');
          pedGrad.addColorStop(1, '#451A03');
          ctx.fillStyle = pedGrad;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(lane.laneX - 102, groundScreenY + 2);
          ctx.quadraticCurveTo(lane.laneX, groundScreenY - 4, lane.laneX + 102, groundScreenY + 2);
          ctx.quadraticCurveTo(lane.laneX + 112, groundScreenY + 14, lane.laneX + 102, groundScreenY + 26);
          ctx.quadraticCurveTo(lane.laneX, groundScreenY + 30, lane.laneX - 102, groundScreenY + 26);
          ctx.quadraticCurveTo(lane.laneX - 112, groundScreenY + 14, lane.laneX - 102, groundScreenY + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = lane.accentColor;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(lane.laneX - 78, groundScreenY + 7);
          ctx.quadraticCurveTo(lane.laneX, groundScreenY + 4, lane.laneX + 78, groundScreenY + 7);
          ctx.stroke();
        }

        // Stacked critters bottom-to-top with progressive sway
        let curY = BASE_GROUND_Y;
        const len = lane.tower.length;
        for (let i = 0; i < len; i++) {
          const c = lane.tower[i];
          const heightFrac = i / Math.max(1, len - 1);
          const swayX = Math.sin(lane.swayPhase) * lane.swayAmp * heightFrac;
          const cy = curY - c.height / 2 + cam;
          curY -= LAYER_STEP;
          if (cy > vt - 90 && cy < vb + 90) {
            drawCritter(
              c.kind,
              lane.laneX + c.offsetX + swayX,
              cy,
              c.width,
              c.height,
              c.squash,
              c.happyTimer > 0,
              lane.swayAmp > 18 && i === len - 1
            );
          }
        }

        if (lane.falling) {
          const f = lane.falling;
          drawCritter(f.kind, f.x, f.y + cam, f.width, f.height, 0, false, false);
        }

        // Swinging vine rope & articulated crane claw (zero roundRect!)
        const topWorldY = getTowerTopY(lane);
        const craneY = Math.max(78, topWorldY + cam - 182);
        const swingX = getCritterSwingX(lane);
        const nextW = Math.max(96, baseWidth - Math.min(28, lane.tower.length * 1.4));
        const towerTopWorldX = getTowerTopWorldX(lane);
        const alignedPerfect = Math.abs(swingX - towerTopWorldX) <= 15;

        if (!lane.falling) {
          const landTargetY = topWorldY - CRITTER_H / 2 + 4 + cam;
          ctx.save();
          if (alignedPerfect) {
            const beamGrad = ctx.createLinearGradient(0, craneY + 24, 0, landTargetY + 24);
            beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
            beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0.08)');
            ctx.fillStyle = beamGrad;
            ctx.beginPath();
            ctx.moveTo(swingX - nextW * 0.44, craneY + 24);
            ctx.lineTo(swingX + nextW * 0.44, craneY + 24);
            ctx.lineTo(towerTopWorldX + nextW * 0.46, landTargetY + 24);
            ctx.lineTo(towerTopWorldX - nextW * 0.46, landTargetY + 24);
            ctx.closePath();
            ctx.fill();
          }
          ctx.strokeStyle = alignedPerfect ? '#FDE047' : lane.accentColor;
          ctx.globalAlpha = alignedPerfect ? 0.72 : 0.28;
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = alignedPerfect ? 3.2 : 2.2;
          ctx.save();
          ctx.translate(towerTopWorldX, landTargetY);
          tracePlumpCritterBody(ctx, nextW * 0.48, CRITTER_H * 0.48);
          ctx.stroke();
          ctx.restore();
          ctx.restore();
        }

        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(lane.laneX, vt - 24);
        ctx.lineTo(swingX, craneY);
        ctx.stroke();

        ctx.strokeStyle = alignedPerfect ? '#FEF08A' : '#FDE68A';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(lane.laneX, vt - 24);
        ctx.lineTo(swingX, craneY);
        ctx.stroke();

        ctx.fillStyle = alignedPerfect ? '#FACC15' : lane.accentColor;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(swingX - 28, craneY + 6);
        ctx.quadraticCurveTo(swingX - 26, craneY - 14, swingX, craneY - 14);
        ctx.quadraticCurveTo(swingX + 26, craneY - 14, swingX + 28, craneY + 6);
        ctx.quadraticCurveTo(swingX + 14, craneY + 12, swingX + 11, craneY + 3);
        ctx.quadraticCurveTo(swingX, craneY, swingX - 11, craneY + 3);
        ctx.quadraticCurveTo(swingX - 14, craneY + 12, swingX - 28, craneY + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (!lane.falling) {
          ctx.save();
          ctx.strokeStyle = alignedPerfect ? '#FDE047' : lane.accentColor;
          ctx.globalAlpha = alignedPerfect ? 0.65 : 0.3;
          ctx.setLineDash([6, 7]);
          ctx.lineWidth = alignedPerfect ? 3.2 : 2.5;
          ctx.beginPath();
          ctx.moveTo(swingX, craneY + 42);
          ctx.lineTo(swingX, Math.min(vb, topWorldY + cam));
          ctx.stroke();
          ctx.restore();

          drawCritter(lane.nextKind, swingX, craneY + 42, nextW, CRITTER_H, 0, alignedPerfect, false);
        }

        // Sculpted Lane Header Crest (zero roundRect!)
        ctx.save();
        ctx.fillStyle = '#052E16';
        ctx.strokeStyle = lane.accentColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lane.laneX - 96, 12);
        ctx.quadraticCurveTo(lane.laneX, 4, lane.laneX + 96, 12);
        ctx.quadraticCurveTo(lane.laneX + 104, 25, lane.laneX + 96, 38);
        ctx.quadraticCurveTo(lane.laneX, 45, lane.laneX - 96, 38);
        ctx.quadraticCurveTo(lane.laneX - 104, 25, lane.laneX - 96, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.font = '900 15px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FEF9C3';
        ctx.fillText(`${lane.label} · ${lane.tower.length} HIGH`, lane.laneX, 25);
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.4);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const tb of tumbled) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, tb.life * 1.3);
        ctx.translate(tb.x, tb.y);
        ctx.rotate(tb.rot);
        drawCritter(tb.kind, 0, 0, tb.width, tb.height, 0, false, true);
        ctx.restore();
      }

      for (const sp of sparkles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (sp.star) {
          for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? sp.size * 1.4 : sp.size * 0.55;
            const ang = (i * Math.PI) / 4;
            if (i === 0) ctx.moveTo(sp.x + Math.cos(ang) * rad, sp.y + Math.sin(ang) * rad);
            else ctx.lineTo(sp.x + Math.cos(ang) * rad, sp.y + Math.sin(ang) * rad);
          }
          ctx.closePath();
        } else {
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.5);
        ctx.translate(c.x, c.y);
        ctx.scale(c.scale, c.scale);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, 0, 0);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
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
    padDropTriggerRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo + (hud.combo > 0 ? 1 : 0)));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} drop animal onto stack`}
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
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1 tabular-nums">
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Animal Stack"
        subtitle="Tap corner / Space when the swinging critter lines up for golden PERFECT combos!"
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
              <Timer className="h-3 w-3 text-amber-400" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,191,36,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {selectedMode === '2v2' ? (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderRoundCorner(3, 'absolute top-2.5 left-2.5')}
            {renderRoundCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        ) : playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Animal Stack"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Animal Stack"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
