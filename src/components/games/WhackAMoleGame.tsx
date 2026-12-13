import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hammer, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type MoleKind = 'normal' | 'golden' | 'helmet';

interface Burrow {
  id: number;
  cx: number;
  cy: number;
  state: 'empty' | 'rising' | 'up' | 'sinking';
  kind: MoleKind;
  pop: number;
  upTimer: number;
  bonked: boolean;
  waitTimer: number;
}

interface MalletPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swingTimer: number;
  swingCooldown: number;
  stunTimer: number;
  score: number;
  bonks: number;
  goldenBonks: number;
  combo: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 880;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 8;
  let padTop = 6;
  let padBot = cssW >= 640 ? 112 : 102;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 228);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 110 : 100;
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 310 && sWing >= sBand) {
      padSide = cssW >= 640 ? 114 : 104;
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

export const WhackAMoleGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<MalletPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padWhackQueueRef = useRef<Record<number, boolean>>({});
  const canvasTapTargetRef = useRef<{ active: boolean; x: number; y: number; whack: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    whack: false,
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

    const burrows: Burrow[] = [];
    const cols = 3;
    const rows = 3;
    const spanX = 256;
    const spanY = 144;
    const x0 = ARENA_W / 2 - spanX;
    const y0 = 188;

    let bid = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        burrows.push({
          id: bid++,
          cx: x0 + c * spanX + (r % 2 === 1 ? 22 : -22),
          cy: y0 + r * spanY,
          state: 'empty',
          kind: 'normal',
          pop: 0,
          upTimer: 0,
          bonked: false,
          waitTimer: 0.3 + Math.random() * 1.25,
        });
      }
    }

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: ARENA_W * 0.34, y: ARENA_H * 0.68 },
      { x: ARENA_W * 0.66, y: ARENA_H * 0.68 },
      { x: ARENA_W * 0.34, y: ARENA_H * 0.38 },
      { x: ARENA_W * 0.66, y: ARENA_H * 0.38 },
    ];

    const players: MalletPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[idx % spawns.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        swingTimer: 0,
        swingCooldown: 0,
        stunTimer: 0,
        score: 0,
        bonks: 0,
        goldenBonks: 0,
        combo: 0,
        maxCombo: 1,
        trail: [],
      };
    });

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      maxLife: number;
      size: number;
      star: boolean;
    }> = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number; scale: number }> = [];
    const comicSplats: Array<{ x: number; y: number; color: string; life: number; maxLife: number; pts: number }> = [];

    const flowers = Array.from({ length: 22 }, (_, i) => ({
      x: 56 + ((i * 173) % (ARENA_W - 112)),
      y: 124 + ((i * 89) % (ARENA_H - 160)),
      color: i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#F9A8D4' : '#BAE6FD',
      phase: i * 0.72,
    }));

    const clouds = Array.from({ length: 4 }, (_, i) => ({
      x: i * 260 + 60,
      y: 34 + (i % 2) * 18,
      scale: 0.9 + (i % 3) * 0.18,
      speed: 11 + (i % 2) * 6,
    }));

    let countdownTimer = 1.9;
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

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18, withStars = true) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 120) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 85 + Math.random() * 260;
        const life = 0.4 + Math.random() * 0.35;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 75,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life,
          maxLife: life,
          size: 4 + Math.random() * 4.8,
          star: withStars && i % 2 === 0,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 92) => {
      if (shockwaves.length >= 20) shockwaves.shift();
      shockwaves.push({ x, y, r: 14, maxR, color, life: 0.36 });
    };

    const whackAt = (p: MalletPlayer, isFinalTen: boolean) => {
      if (p.swingCooldown > 0 || p.stunTimer > 0) return;
      p.swingTimer = 0.24;
      p.swingCooldown = isFinalTen ? 0.21 : 0.25;
      const feverMult = isFinalTen ? 2 : 1;

      let hitBurrow: Burrow | null = null;
      let bestDist = 96;
      for (const b of burrows) {
        if (b.state === 'empty' || b.bonked || b.pop < 0.22) continue;
        const d = Math.hypot(p.x - b.cx, p.y - (b.cy - b.pop * 28));
        if (d < bestDist) {
          bestDist = d;
          hitBurrow = b;
        }
      }

      if (!hitBurrow) {
        p.combo = 0;
        soundEngine.playClick();
        spawnRing(p.x, p.y, 'rgba(255,255,255,0.48)', 48);
        return;
      }

      hitBurrow.bonked = true;
      hitBurrow.state = 'sinking';

      if (hitBurrow.kind === 'helmet') {
        p.score = Math.max(0, p.score - 15);
        p.combo = 0;
        p.stunTimer = 0.5;
        screenShake = Math.max(screenShake, 0.42);
        soundEngine.playMoleBonk('helmet');
        spawnBurst(hitBurrow.cx, hitBurrow.cy - 28, '#CBD5E1', 20, true);
        spawnRing(hitBurrow.cx, hitBurrow.cy - 18, '#EF4444', 94);
        if (callouts.length >= 16) callouts.shift();
        callouts.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 62,
          text: 'CLANG! -15',
          color: '#FCA5A5',
          life: 1.0,
          scale: 1.22,
        });
      } else {
        p.bonks += 1;
        p.combo += 1;
        const streakMult = Math.min(4, Math.max(1, p.combo));
        if (streakMult > p.maxCombo) p.maxCombo = streakMult;
        const isGold = hitBurrow.kind === 'golden';
        if (isGold) p.goldenBonks += 1;
        const base = isGold ? 25 : 10;
        const pts = base * streakMult * feverMult;
        p.score += pts;

        soundEngine.playMoleBonk(isGold ? 'golden' : 'normal');
        if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
        screenShake = Math.max(screenShake, isGold ? 0.36 : streakMult >= 3 ? 0.24 : 0.14);

        if (comicSplats.length >= 10) comicSplats.shift();
        comicSplats.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 32,
          color: isGold ? '#FDE047' : p.color,
          life: 0.28,
          maxLife: 0.28,
          pts: isGold ? 10 : 8,
        });

        spawnBurst(
          hitBurrow.cx,
          hitBurrow.cy - 28,
          isGold ? '#FACC15' : p.color,
          isGold ? 28 : 18,
          true
        );
        spawnRing(
          hitBurrow.cx,
          hitBurrow.cy - 18,
          isGold ? '#FDE047' : p.color,
          isGold ? 112 : 88
        );
        if (callouts.length >= 16) callouts.shift();
        const multTag = streakMult >= 2 ? ` · x${streakMult}` : '';
        callouts.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 64,
          text: isGold ? `+${pts} GOLD${multTag}!` : `+${pts}${multTag}`,
          color: isGold ? '#FEF08A' : streakMult >= 3 ? '#FDE047' : '#86EFAC',
          life: 0.98,
          scale: isGold ? 1.32 : streakMult >= 3 ? 1.18 : 1.06,
        });
      }
      syncHud();
    };

    const keyDown = (e: KeyboardEvent) => {
      const low = e.key.toLowerCase();
      if ((low === 'escape' || low === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const isFinalTen = remaining <= FEVER_THRESHOLD;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) whackAt(p1, isFinalTen);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) whackAt(p2, isFinalTen);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) whackAt(p3, isFinalTen);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) whackAt(p4, isFinalTen);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || isPausedRef.current || finished || countdownTimer > 0) return;
      soundEngine.unlockNow();
      const rect = canvas.getBoundingClientRect();
      const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
      const x = (e.clientX - rect.left - offsetX) / scaleView;
      const y = (e.clientY - rect.top - offsetY) / scaleView;
      canvasTapTargetRef.current = { active: true, x, y, whack: true };
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);

    const drawBurrow = (b: Burrow) => {
      ctx.save();
      ctx.translate(b.cx, b.cy);
      ctx.scale(1.52, 1.52);
      ctx.translate(-b.cx, -b.cy);

      ctx.fillStyle = 'rgba(2, 44, 22, 0.45)';
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 7, 66, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      const rimGrad = ctx.createLinearGradient(b.cx, b.cy - 24, b.cx, b.cy + 24);
      rimGrad.addColorStop(0, '#92400E');
      rimGrad.addColorStop(0.55, '#78350F');
      rimGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy, 60, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 1, 50, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      if (b.pop > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(b.cx - 56, b.cy + 2);
        ctx.lineTo(b.cx - 56, b.cy - 110);
        ctx.quadraticCurveTo(b.cx, b.cy - 134, b.cx + 56, b.cy - 110);
        ctx.lineTo(b.cx + 56, b.cy + 2);
        ctx.quadraticCurveTo(b.cx, b.cy + 17, b.cx - 56, b.cy + 2);
        ctx.closePath();
        ctx.clip();

        const moleY = b.cy + 40 - b.pop * 74;
        const bodyGrad = ctx.createRadialGradient(b.cx - 12, moleY - 14, 4, b.cx, moleY + 10, 44);
        if (b.kind === 'golden') {
          bodyGrad.addColorStop(0, '#FEF9C3');
          bodyGrad.addColorStop(0.45, '#FACC15');
          bodyGrad.addColorStop(1, '#A16207');
        } else {
          bodyGrad.addColorStop(0, '#D97706');
          bodyGrad.addColorStop(0.55, '#92400E');
          bodyGrad.addColorStop(1, '#451A03');
        }

        if (b.kind === 'golden') {
          const gGlow = ctx.createRadialGradient(b.cx, moleY + 4, 8, b.cx, moleY + 4, 48);
          gGlow.addColorStop(0, 'rgba(253, 224, 71, 0.62)');
          gGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.fillStyle = gGlow;
          ctx.beginPath();
          ctx.arc(b.cx, moleY + 4, 48, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(b.cx - 34, moleY + 52);
        ctx.bezierCurveTo(b.cx - 38, moleY + 12, b.cx - 32, moleY - 30, b.cx, moleY - 30);
        ctx.bezierCurveTo(b.cx + 32, moleY - 30, b.cx + 38, moleY + 12, b.cx + 34, moleY + 52);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.stroke();

        ctx.fillStyle = b.kind === 'golden' ? '#FEF08A' : '#FDE68A';
        ctx.beginPath();
        ctx.ellipse(b.cx, moleY + 34, 21, 18, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FED7AA';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(b.cx + side * 24, moleY + 28, 9, 6, side * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (b.kind === 'helmet') {
          const helm = ctx.createLinearGradient(b.cx - 38, moleY - 32, b.cx + 38, moleY + 6);
          helm.addColorStop(0, '#F8FAFC');
          helm.addColorStop(0.5, '#94A3B8');
          helm.addColorStop(1, '#334155');
          ctx.fillStyle = helm;
          ctx.beginPath();
          ctx.arc(b.cx, moleY + 3, 37, Math.PI, 0);
          ctx.quadraticCurveTo(b.cx, moleY + 8, b.cx - 37, moleY + 3);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.stroke();

          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.moveTo(b.cx - 43, moleY + 3);
          ctx.quadraticCurveTo(b.cx, moleY - 2, b.cx + 43, moleY + 3);
          ctx.quadraticCurveTo(b.cx + 43, moleY + 10, b.cx, moleY + 8);
          ctx.quadraticCurveTo(b.cx - 43, moleY + 10, b.cx - 43, moleY + 3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(b.cx, moleY - 16, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else if (b.kind === 'golden') {
          ctx.fillStyle = '#FEF08A';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(b.cx - 15, moleY - 25);
          ctx.lineTo(b.cx - 12, moleY - 41);
          ctx.lineTo(b.cx - 4, moleY - 31);
          ctx.lineTo(b.cx, moleY - 45);
          ctx.lineTo(b.cx + 4, moleY - 31);
          ctx.lineTo(b.cx + 12, moleY - 41);
          ctx.lineTo(b.cx + 15, moleY - 25);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#F43F5E';
          ctx.beginPath();
          ctx.arc(b.cx, moleY - 31, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (b.bonked) {
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          for (const ex of [b.cx - 11, b.cx + 11]) {
            ctx.beginPath();
            ctx.moveTo(ex - 4, moleY + 1);
            ctx.lineTo(ex + 4, moleY + 9);
            ctx.moveTo(ex + 4, moleY + 1);
            ctx.lineTo(ex - 4, moleY + 9);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#090514';
          ctx.beginPath();
          ctx.arc(b.cx - 11, moleY + 6, 4.5, 0, Math.PI * 2);
          ctx.arc(b.cx + 11, moleY + 6, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(b.cx - 12.3, moleY + 4.3, 1.6, 0, Math.PI * 2);
          ctx.arc(b.cx + 9.7, moleY + 4.3, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#FDE68A';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(b.cx, moleY + 18, 14, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FB7185';
        ctx.beginPath();
        ctx.ellipse(b.cx, moleY + 14.5, 6.2, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 3, 55, 19, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();

      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 3, 55, 19, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();

      ctx.restore();
    };

    const drawMallet = (p: MalletPlayer) => {
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.3;
          ctx.lineWidth = 5 + i * 1.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.94, 1.94);

      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = 0.68;
      ctx.beginPath();
      ctx.arc(0, 6, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (p.stunTimer > 0) {
        ctx.rotate(Math.sin(elapsed * 32) * 0.24);
      }

      const swingAngle = p.swingTimer > 0 ? -1.08 * Math.sin((p.swingTimer / 0.24) * Math.PI) : 0.24;
      ctx.rotate(swingAngle);

      const handle = ctx.createLinearGradient(8, -6, 48, 8);
      handle.addColorStop(0, '#FDE68A');
      handle.addColorStop(0.55, '#D97706');
      handle.addColorStop(1, '#78350F');
      ctx.fillStyle = handle;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(6, -4.5);
      ctx.quadraticCurveTo(28, -5.5, 48, -6.5);
      ctx.quadraticCurveTo(53, 0, 48, 6.5);
      ctx.quadraticCurveTo(28, 5.5, 6, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const headGrad = ctx.createLinearGradient(-24, -22, 16, 22);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.24, p.color);
      headGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -19);
      ctx.quadraticCurveTo(-6, -24, 6, -19);
      ctx.bezierCurveTo(14, -14, 14, 14, 6, 19);
      ctx.quadraticCurveTo(-6, 24, -18, 19);
      ctx.bezierCurveTo(-26, 14, -26, -14, -18, -19);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-17, -15);
      ctx.quadraticCurveTo(-21, 0, -17, 15);
      ctx.moveTo(5, -15);
      ctx.quadraticCurveTo(9, 0, 5, 15);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(label, -6, 0);
      ctx.fillText(label, -6, 0);

      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#064E3B';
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

      const sky = ctx.createLinearGradient(0, vt, 0, vb);
      sky.addColorStop(0, isFinalTen ? '#F59E0B' : '#38BDF8');
      sky.addColorStop(0.2, isFinalTen ? '#FDE68A' : '#BAE6FD');
      sky.addColorStop(0.24, '#16A34A');
      sky.addColorStop(1, '#052E16');
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, vl - 40, vt - 40, vr + 40, vb + 40);
      ctx.fill();

      for (const cl of clouds) {
        const cx = ((cl.x + elapsed * cl.speed) % (ARENA_W + 240)) - 120;
        ctx.save();
        ctx.translate(cx, cl.y);
        ctx.scale(cl.scale, cl.scale);
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 34, 15, 0, 0, Math.PI * 2);
        ctx.ellipse(-20, 4, 22, 12, 0, 0, Math.PI * 2);
        ctx.ellipse(22, 4, 24, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.moveTo(vl - 40, vb + 40);
      ctx.lineTo(vl - 40, 114);
      ctx.quadraticCurveTo(ARENA_W * 0.24, 60, ARENA_W * 0.52, 104);
      ctx.quadraticCurveTo(ARENA_W * 0.8, 54, vr + 40, 108);
      ctx.lineTo(vr + 40, vb + 40);
      ctx.closePath();
      ctx.fill();

      const lawnRx = Math.max(580, (vr - vl) * 0.72);
      const lawn = ctx.createRadialGradient(ARENA_W / 2, ARENA_H * 0.6, 80, ARENA_W / 2, ARENA_H * 0.6, lawnRx);
      lawn.addColorStop(0, isFinalTen ? '#4ADE80' : '#22C55E');
      lawn.addColorStop(0.65, '#15803D');
      lawn.addColorStop(1, '#052E16');
      ctx.fillStyle = lawn;
      ctx.beginPath();
      ctx.ellipse(ARENA_W / 2, ARENA_H * 0.62, lawnRx, Math.max(300, (vb - vt) * 0.58), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDE68A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(vl - 40, 80);
      ctx.quadraticCurveTo(ARENA_W * 0.5, 74, vr + 40, 80);
      ctx.lineTo(vr + 40, 92);
      ctx.quadraticCurveTo(ARENA_W * 0.5, 86, vl - 40, 92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const startFenceX = Math.floor((vl - 40) / 46) * 46 + 18;
      for (let fx = startFenceX; fx < vr + 40; fx += 46) {
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.moveTo(fx, 100);
        ctx.lineTo(fx, 64);
        ctx.quadraticCurveTo(fx + 13, 48, fx + 26, 64);
        ctx.lineTo(fx + 26, 100);
        ctx.quadraticCurveTo(fx + 13, 104, fx, 100);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      for (const fl of flowers) {
        const sway = Math.sin(elapsed * 2.5 + fl.phase) * 3;
        ctx.fillStyle = fl.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(fl.x + sway, fl.y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(fl.x + sway, fl.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isFinalTen) {
        ctx.save();
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'GOLDEN FEVER · 2X POINTS!';
        ctx.strokeText(fText, ARENA_W * 0.5, 32);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(fText, ARENA_W * 0.5, 32);
        ctx.restore();
      }

      burrows.forEach(drawBurrow);

      // Comic Starburst Impact Decals
      for (const cs of comicSplats) {
        const prog = cs.life / cs.maxLife;
        ctx.save();
        ctx.globalAlpha = prog;
        ctx.translate(cs.x, cs.y);
        ctx.scale(1.4 - prog * 0.4, 1.4 - prog * 0.4);
        ctx.fillStyle = cs.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < cs.pts * 2; i++) {
          const rad = i % 2 === 0 ? 42 : 20;
          const a = (i * Math.PI) / cs.pts;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.4);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      players.forEach(drawMallet);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (pt.star) {
          for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? pt.size * 1.45 : pt.size * 0.55;
            const ang = (i * Math.PI) / 4;
            if (i === 0) ctx.moveTo(pt.x + Math.cos(ang) * rad, pt.y + Math.sin(ang) * rad);
            else ctx.lineTo(pt.x + Math.cos(ang) * rad, pt.y + Math.sin(ang) * rad);
          }
          ctx.closePath();
        } else {
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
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
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      const is2v2 = selectedMode === '2v2';
      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.bonks} bonks`,
        numericScore: p.score,
        isWinner: false,
      }));
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];

      if (is2v2) {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        const bWins = teamB >= teamA;
        headline =
          teamA === teamB
            ? '2v2 Meadow Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Garden!'
            : 'Team B (P2 + P4) Rules the Garden!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          return { ...e, isWinner: isA ? aWins : bWins };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Garden Mallet Tie!' : `${winners[0].name} Wins the Meadow!`;
        subline = `${topScore} pts · ${winners[0].bonks} moles bonked`;
      }

      const totalBonks = players.reduce((acc, p) => acc + p.bonks, 0);
      const totalGold = players.reduce((acc, p) => acc + p.goldenBonks, 0);
      const topCombo = Math.max(...players.map((p) => p.maxCombo), 1);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Moles Bonked: ${totalBonks}`,
          `Golden Moles: ${totalGold}`,
          `Peak Multiplier: x${topCombo}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.4);

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.vy += 340 * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = comicSplats.length - 1; i >= 0; i--) {
          comicSplats[i].life -= dt;
          if (comicSplats[i].life <= 0) comicSplats.splice(i, 1);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11);
          sw.life -= dt;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }

        for (let i = callouts.length - 1; i >= 0; i--) {
          callouts[i].y -= 32 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const step = Math.ceil(countdownTimer * 1.45);
          if (step !== lastCountdown && step >= 1 && step <= 3) {
            lastCountdown = step;
            setCountdownText(String(step));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= FEVER_THRESHOLD;
          if (isFinalTen && !feverTriggered) {
            feverTriggered = true;
            setIsFeverHud(true);
            screenShake = 0.55;
            soundEngine.playFrenzyAlert();
            spawnRing(ARENA_W * 0.5, ARENA_H * 0.5, '#FACC15', 320);
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.36,
              text: 'GOLDEN FEVER · 2X!',
              color: '#FDE047',
              life: 1.5,
              scale: 1.4,
            });
          }

          for (const b of burrows) {
            if (b.state === 'empty') {
              b.waitTimer -= dt;
              if (b.waitTimer <= 0) {
                const roll = Math.random();
                const goldThreshold = isFinalTen ? 0.54 : 0.38;
                b.kind = roll < 0.15 ? 'helmet' : roll < goldThreshold ? 'golden' : 'normal';
                b.bonked = false;
                b.state = 'rising';
                b.pop = 0;
                b.upTimer = isFinalTen ? 0.8 + Math.random() * 0.42 : 1.08 + Math.random() * 0.52;
              }
            } else if (b.state === 'rising') {
              b.pop = Math.min(1, b.pop + dt * (isFinalTen ? 6.6 : 5.6));
              if (b.pop >= 1) b.state = 'up';
            } else if (b.state === 'up') {
              b.upTimer -= dt;
              if (b.upTimer <= 0) b.state = 'sinking';
            } else if (b.state === 'sinking') {
              b.pop = Math.max(0, b.pop - dt * (b.bonked ? 8 : 4.5));
              if (b.pop <= 0) {
                b.state = 'empty';
                b.waitTimer = (isFinalTen ? 0.22 : 0.48) + Math.random() * (isFinalTen ? 0.6 : 0.92);
              }
            }
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.swingTimer > 0) p.swingTimer = Math.max(0, p.swingTimer - dt);
            if (p.swingCooldown > 0) p.swingCooldown = Math.max(0, p.swingCooldown - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padWhackQueueRef.current[p.id]) {
              padWhackQueueRef.current[p.id] = false;
              whackAt(p, isFinalTen);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              let bestBurrow: Burrow | null = null;
              let bestVal = -Infinity;
              for (const b of burrows) {
                if (b.state === 'empty' || b.bonked || b.kind === 'helmet' || b.pop < 0.22) continue;
                const d = Math.hypot(b.cx - p.x, b.cy - 20 - p.y);
                const val = (b.kind === 'golden' ? 280 : 130) - d;
                if (val > bestVal) {
                  bestVal = val;
                  bestBurrow = b;
                }
              }
              if (bestBurrow) {
                ix = bestBurrow.cx - p.x;
                iy = bestBurrow.cy - 20 - p.y;
                if (Math.hypot(ix, iy) < 42 && p.swingCooldown <= 0) {
                  whackAt(p, isFinalTen);
                }
              } else {
                ix = ARENA_W * 0.5 - p.x;
                iy = ARENA_H * 0.55 - p.y;
              }
            } else if (playerCount === 1 && canvasTapTargetRef.current.active) {
              const tgt = canvasTapTargetRef.current;
              p.x = Math.max(64, Math.min(ARENA_W - 64, tgt.x));
              p.y = Math.max(118, Math.min(ARENA_H - 54, tgt.y));
              if (tgt.whack) {
                tgt.whack = false;
                tgt.active = false;
                whackAt(p, isFinalTen);
              }
              p.trail.push({ x: p.x, y: p.y });
              if (p.trail.length > 6) p.trail.shift();
              return;
            } else {
              const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
              ix += pad.x;
              iy += pad.y;
              if (p.id === 1) {
                if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
                if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) iy -= 1;
                if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) iy += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowLeft')) ix -= 1;
                if (keys.has('ArrowRight')) ix += 1;
                if (keys.has('ArrowUp')) iy -= 1;
                if (keys.has('ArrowDown')) iy += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyJ')) ix -= 1;
                if (keys.has('KeyL')) ix += 1;
                if (keys.has('KeyI')) iy -= 1;
                if (keys.has('KeyK')) iy += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyF')) ix -= 1;
                if (keys.has('KeyH')) ix += 1;
                if (keys.has('KeyT')) iy -= 1;
                if (keys.has('KeyG')) iy += 1;
              }
            }

            const mag = Math.hypot(ix, iy);
            if (mag > 0.08 && p.stunTimer <= 0) {
              const spd = (p.isAi ? 360 : 410) * (isFinalTen ? 1.12 : 1);
              p.vx = (ix / mag) * spd;
              p.vy = (iy / mag) * spd;
            } else {
              p.vx *= 0.8;
              p.vy *= 0.8;
            }

            p.x = Math.max(64, Math.min(ARENA_W - 64, p.x + p.vx * dt));
            p.y = Math.max(118, Math.min(ARENA_H - 54, p.y + p.vy * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 6) p.trail.shift();
          });

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.14) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padWhackQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 38)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 38)),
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
    const mult = Math.min(4, Math.max(1, hud.combo));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move mallet and whack`}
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
          <Hammer className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Whack A Mole"
        subtitle="Drag pad / keys to aim · Tap corner / Space (or tap moles in 1P) to Bonk · Dodge helmets!"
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
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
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
              const mult = Math.min(4, Math.max(1, p.combo));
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
          gameTitle="Whack A Mole"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Whack A Mole"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
